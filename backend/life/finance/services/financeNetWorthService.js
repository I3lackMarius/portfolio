import { financeSummaryService } from './financeSummaryService.js';
import { financeAssetService } from './financeAssetService.js';
import { financeLiabilityService } from './financeLiabilityService.js';
import { checkedBalanceSheetSum, parseBalanceSheetAsOf } from './financeBalanceSheetHelpers.js';

export const financeNetWorthService = {
  async get(req) {
    const asOf = parseBalanceSheetAsOf(req.query?.asOf);
    const [summary, assetResult, liabilityResult] = await Promise.all([
      financeSummaryService.get(req, { includeArchivedAccounts: true }),
      financeAssetService.list(req, { includeArchived: true }),
      financeLiabilityService.list(req, { includeArchived: true }),
    ]);

    const assets = assetResult.assets.filter(
      (asset) =>
        asset.valuation &&
        (!asset.archivedAt || asset.archivedAt.slice(0, 10) > asOf),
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
          unavailableAccounts: 0,
          unvaluedAssets: 0,
          unvaluedLiabilities: 0,
        });
      }
      return byCurrency.get(currency);
    };

    for (const account of summary.accounts) {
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
    for (const asset of assets) {
      const current = ensure(asset.currency);
      if (asset.valuation) {
        current.assetsMinor = checkedBalanceSheetSum([
          current.assetsMinor,
          asset.valuation.valueMinor,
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

    return {
      asOf,
      currencies: [...byCurrency.values()]
        .sort((left, right) => left.currency.localeCompare(right.currency))
        .map((value) => {
          const knownNetWorthMinor = checkedBalanceSheetSum([
            value.cashMinor,
            value.assetsMinor,
            -value.liabilitiesMinor,
          ]);
          const status =
            value.unavailableAccounts > 0 ||
            value.unvaluedAssets > 0 ||
            value.unvaluedLiabilities > 0
              ? 'partial'
              : 'available';
          return {
            currency: value.currency,
            status,
            cashMinor: value.cashMinor,
            assetsMinor: value.assetsMinor,
            liabilitiesMinor: value.liabilitiesMinor,
            knownNetWorthMinor,
            unavailableAccounts: value.unavailableAccounts,
            unvaluedAssets: value.unvaluedAssets,
            unvaluedLiabilities: value.unvaluedLiabilities,
          };
        }),
    };
  },
};
