import { financeBalanceSheetRepository } from '../repositories/financeBalanceSheetRepository.js';
import {
  getMortgageBalanceAt,
  createMortgageAmortizationSchedule,
  MortgageDomainError,
  parseAnnualInterestBasisPoints,
} from '../domain/mortgages.js';
import { financeMortgagePaymentRepository } from '../repositories/financeMortgagePaymentRepository.js';
import { financeMortgageService, serializeMortgagePayment } from './financeMortgageService.js';
import { parseBalanceSheetAsOf } from './financeBalanceSheetHelpers.js';
import { requestContext } from './serviceHelpers.js';
import { parseBalanceSheetAmount } from './financeBalanceSheetHelpers.js';
import { financeError } from '../financeErrors.js';
import { assertAllowedBody, requireDateOnly } from './serviceHelpers.js';
import { createFinanceBalanceSheetService } from './financeBalanceSheetServiceFactory.js';

const parseLiabilityFields = (body, { kind, currency }) => {
  if (kind !== 'mortgage') {
    if (body.mortgageTerms !== undefined) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    return {};
  }
  if (body.mortgageTerms === undefined) return {};
  assertAllowedBody(body.mortgageTerms, [
    'annualInterestRatePercent',
    'monthlyPayment',
    'termMonths',
    'startDate',
  ]);
  const terms = body.mortgageTerms;
  const termMonths = Number(terms.termMonths);
  if (
    !Number.isSafeInteger(termMonths) ||
    termMonths < 1 ||
    termMonths > 600
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
      field: 'mortgageTerms.termMonths',
    });
  }
  let annualInterestRateBasisPoints;
  try {
    annualInterestRateBasisPoints = parseAnnualInterestBasisPoints(
      terms.annualInterestRatePercent,
    );
  } catch (error) {
    if (error instanceof MortgageDomainError) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'mortgageTerms.annualInterestRatePercent',
      });
    }
    throw error;
  }
  const monthlyPaymentMinor = parseBalanceSheetAmount(
    terms.monthlyPayment,
    currency,
  );
  return {
    recordFields: {
      mortgageTerms: {
        annualInterestRateBasisPoints,
        monthlyPaymentMinor,
        termMonths,
        startDate: requireDateOnly(
          terms.startDate,
          'mortgageTerms.startDate',
        ),
      },
    },
  };
};

const balanceSheetService = createFinanceBalanceSheetService({
  entityName: 'Liability',
  collectionName: 'liabilities',
  auditEntityType: 'liability',
  valuationAuditEntityType: 'liabilityValuation',
  recordField: 'liabilityId',
  amountField: 'balanceMinor',
  amountInputField: 'balance',
  kinds: ['mortgage', 'loan', 'credit_card', 'other'],
  allowZero: true,
  repository: financeBalanceSheetRepository,
  additionalAllowedFields: ['mortgageTerms'],
  parseAdditionalFields: parseLiabilityFields,
  revisionField: 'revision',
});

export const financeLiabilityService = {
  ...balanceSheetService,
  async list(req, options) {
    const result = await balanceSheetService.list(req, options);
    const { tenantId } = requestContext(req);
    const asOf = parseBalanceSheetAsOf(req.query?.asOf);
    const liabilities = await Promise.all(
      result.liabilities.map(async (liability) => {
        if (liability.kind !== 'mortgage') return liability;
        const payments = await financeMortgagePaymentRepository.listByLiability(
          tenantId,
          liability.id,
          asOf,
        );
        const currentBalance = getMortgageBalanceAt(
          liability.valuations,
          payments,
          asOf,
        );
        return {
          ...liability,
          valuation: currentBalance
            ? {
                valuationDate: currentBalance.date,
                balanceMinor: currentBalance.balanceMinor,
              }
            : null,
          mortgagePayments: payments.map(serializeMortgagePayment),
          ...(liability.mortgageTerms && currentBalance
            ? {
                amortization: createMortgageAmortizationSchedule(
                  currentBalance.balanceMinor,
                  liability.mortgageTerms,
                  asOf,
                ),
              }
            : {}),
        };
      }),
    );
    return { ...result, liabilities };
  },
  createMortgagePayment(req) {
    return financeMortgageService.createPayment(req);
  },
  listMortgagePayments(req) {
    return financeMortgageService.listPayments(req);
  },
};
