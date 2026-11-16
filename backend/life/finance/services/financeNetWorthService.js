import { financeSummaryService } from './financeSummaryService.js';
import { financeAssetService } from './financeAssetService.js';
import { financeLiabilityService } from './financeLiabilityService.js';
import { financeInvestmentService } from './financeInvestmentService.js';
import { financeFxRateRepository } from '../repositories/financeFxRateRepository.js';
import { convertMinorUnits, formatFxRate } from '../domain/fxRates.js';
import { requirePlanningCurrency } from './financePlanningHelpers.js';
import { checkedBalanceSheetSum, parseBalanceSheetAsOf } from './financeBalanceSheetHelpers.js';

const getApplicableRate = (fromCurrency, toCurrency, rates) => {
  const candidates = rates
    .flatMap((rate) => {
      if (
        rate.baseCurrency === fromCurrency &&
        rate.quoteCurrency === toCurrency
      ) {
        return [{ rate, inverse: false }];
      }
      if (
        rate.baseCurrency === toCurrency &&
        rate.quoteCurrency === fromCurrency
      ) {
        return [{ rate, inverse: true }];
      }
      return [];
    })
    .sort(
      (left, right) =>
        right.rate.effectiveDate.localeCompare(left.rate.effectiveDate) ||
        Number(left.inverse) - Number(right.inverse) ||
        String(right.rate._id).localeCompare(String(left.rate._id)),
    );
  return candidates[0] ?? null;
};

export const financeNetWorthService = {
  async get(req) {
    const asOf = parseBalanceSheetAsOf(req.query?.asOf);
    const reportingCurrency = req.query?.reportingCurrency
      ? requirePlanningCurrency(req.query.reportingCurrency)
      : undefined;
    const [
      summary,
      assetResult,
      liabilityResult,
      investmentResult,
      fxRates,
    ] = await Promise.all([
      financeSummaryService.get(req, { includeArchivedAccounts: true }),
      financeAssetService.list(req, { includeArchived: true }),
      financeLiabilityService.list(req, { includeArchived: true }),
      financeInvestmentService.list(req, { includeArchived: true }),
      reportingCurrency
        ? financeFxRateRepository.listByTenant(req.life.tenant._id, { asOf })
        : Promise.resolve([]),
    ]);

    const assets = assetResult.assets.filter(
      (asset) =>
        asset.valuation &&
        (!asset.archivedAt || asset.archivedAt.slice(0, 10) > asOf),
    );
    const portfolios = investmentResult.portfolios.filter(
      (portfolio) =>
        !portfolio.archivedAt || portfolio.archivedAt.slice(0, 10) > asOf,
    );
    const mappedCashAccountIds = new Set(
      investmentResult.portfolios
        .map((portfolio) => portfolio.cashAccountId)
        .filter(Boolean),
    );
    const liabilities = liabilityResult.liabilities.filter(
      (liability) =>
        liability.valuation &&
        (!liability.archivedAt || liability.archivedAt.slice(0, 10) > asOf),
    );
    const byCurrency = new Map();
    const ensure = (currency) => {
      if (!byCurrency.has(currency)) {
        byCurrency.set(currency, {
          currency,
          cashMinor: 0,
          assetsMinor: 0,
          liabilitiesMinor: 0,
          investmentCashMinor: 0,
          securitiesValueMinor: 0,
          unavailableAccounts: 0,
          unvaluedAssets: 0,
          unvaluedLiabilities: 0,
          unvaluedPortfolios: 0,
        });
      }
      return byCurrency.get(currency);
    };

    for (const account of summary.accounts) {
      if (mappedCashAccountIds.has(account.accountId)) continue;
      if (account.archivedAt && account.archivedAt.slice(0, 10) <= asOf) {
        continue;
      }
      const current = ensure(account.currency);
      if (account.balance.status === 'available') {
        current.cashMinor = checkedBalanceSheetSum([
          current.cashMinor,
          account.balance.amountMinor,
        ]);
      } else {
        current.unavailableAccounts += 1;
      }
    }
    for (const portfolio of portfolios) {
      const current = ensure(portfolio.currency);
      current.investmentCashMinor = checkedBalanceSheetSum([
        current.investmentCashMinor,
        portfolio.cashBalanceMinor,
      ]);
      if (portfolio.valueStatus === 'available') {
        current.securitiesValueMinor = checkedBalanceSheetSum([
          current.securitiesValueMinor,
          portfolio.securitiesValueMinor,
        ]);
      } else {
        current.unvaluedPortfolios += 1;
      }
    }
    for (const asset of assets) {
      const current = ensure(asset.currency);
      if (asset.valuation) {
        current.assetsMinor = checkedBalanceSheetSum([
          current.assetsMinor,
          asset.valuation.ownedValueMinor ?? asset.valuation.valueMinor,
        ]);
      }
    }
    for (const liability of liabilities) {
      const current = ensure(liability.currency);
      if (liability.valuation) {
        current.liabilitiesMinor = checkedBalanceSheetSum([
          current.liabilitiesMinor,
          liability.valuation.balanceMinor,
        ]);
      }
    }

    const currencies = [...byCurrency.values()]
        .sort((left, right) => left.currency.localeCompare(right.currency))
        .map((value) => {
          const knownNetWorthMinor = checkedBalanceSheetSum([
            value.cashMinor,
            value.assetsMinor,
            -value.liabilitiesMinor,
            value.investmentCashMinor,
            value.securitiesValueMinor,
          ]);
          const status =
            value.unavailableAccounts > 0 ||
            value.unvaluedAssets > 0 ||
            value.unvaluedLiabilities > 0 ||
            value.unvaluedPortfolios > 0
              ? 'partial'
              : 'available';
          return {
            currency: value.currency,
            status,
            cashMinor: value.cashMinor,
            assetsMinor: value.assetsMinor,
            liabilitiesMinor: value.liabilitiesMinor,
            investmentCashMinor: value.investmentCashMinor,
            securitiesValueMinor: value.securitiesValueMinor,
            knownNetWorthMinor,
            unavailableAccounts: value.unavailableAccounts,
            unvaluedAssets: value.unvaluedAssets,
            unvaluedLiabilities: value.unvaluedLiabilities,
            unvaluedPortfolios: value.unvaluedPortfolios,
          };
        });
    const converted = reportingCurrency
      ? (() => {
          const amounts = [];
          const conversionRates = [];
          const missingCurrencies = [];
          const partialCurrencies = [];
          for (const value of currencies) {
            if (value.currency === reportingCurrency) {
              amounts.push(value.knownNetWorthMinor);
              if (value.status === 'partial') {
                partialCurrencies.push(value.currency);
              }
              continue;
            }
            const applicable = getApplicableRate(
              value.currency,
              reportingCurrency,
              fxRates,
            );
            if (!applicable) {
              missingCurrencies.push(value.currency);
              continue;
            }
            amounts.push(
              convertMinorUnits(
                value.knownNetWorthMinor,
                value.currency,
                reportingCurrency,
                applicable.rate.rateScaled,
                { inverse: applicable.inverse },
              ),
            );
            conversionRates.push({
              fromCurrency: value.currency,
              toCurrency: reportingCurrency,
              rate: formatFxRate(applicable.rate.rateScaled),
              effectiveDate: applicable.rate.effectiveDate,
              inverse: applicable.inverse,
            });
            if (value.status === 'partial') {
              partialCurrencies.push(value.currency);
            }
          }
          return {
            currency: reportingCurrency,
            status:
              missingCurrencies.length || partialCurrencies.length
                ? 'partial'
                : 'available',
            knownNetWorthMinor: checkedBalanceSheetSum(amounts),
            missingCurrencies,
            partialCurrencies,
            conversionRates,
          };
        })()
      : undefined;
    return {
      asOf,
      currencies,
      ...(converted ? { converted } : {}),
    };
  },
};
