import { financeBalanceSheetRepository } from '../repositories/financeBalanceSheetRepository.js';
import { MortgageDomainError, parsePercentageBasisPoints } from '../domain/mortgages.js';
import { financeError } from '../financeErrors.js';
import { requestContext } from './serviceHelpers.js';
import { createFinanceBalanceSheetService } from './financeBalanceSheetServiceFactory.js';

const parseOwnershipFields = (body, { kind }) => {
  if (kind !== 'property' && body.ownershipPercent !== undefined) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  let ownershipBasisPoints = 10_000;
  if (kind === 'property' && body.ownershipPercent !== undefined) {
    try {
      ownershipBasisPoints = parsePercentageBasisPoints(body.ownershipPercent);
    } catch (error) {
      if (error instanceof MortgageDomainError) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
          field: 'ownershipPercent',
        });
      }
      throw error;
    }
  }
  return { recordFields: { ownershipBasisPoints } };
};

const balanceSheetService = createFinanceBalanceSheetService({
  entityName: 'Asset',
  collectionName: 'assets',
  auditEntityType: 'asset',
  valuationAuditEntityType: 'assetValuation',
  recordField: 'assetId',
  amountField: 'valueMinor',
  amountInputField: 'value',
  kinds: ['property', 'vehicle', 'valuable', 'other'],
  allowZero: false,
  repository: financeBalanceSheetRepository,
  additionalAllowedFields: ['ownershipPercent'],
  parseAdditionalFields: parseOwnershipFields,
});

const applyOwnershipShare = (valueMinor, ownershipBasisPoints) => {
  const owned = (BigInt(valueMinor) * BigInt(ownershipBasisPoints) + 5_000n) / 10_000n;
  if (owned > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(owned);
};

const withOwnershipValues = (asset) => ({
  ...asset,
  ...(asset.valuation
    ? {
        valuation: {
          ...asset.valuation,
          ownedValueMinor: applyOwnershipShare(
            asset.valuation.valueMinor,
            asset.ownershipBasisPoints ?? 10_000,
          ),
        },
      }
    : {}),
  ...(asset.valuations
    ? {
        valuations: asset.valuations.map((valuation) => ({
          ...valuation,
          ownedValueMinor: applyOwnershipShare(
            valuation.valueMinor,
            asset.ownershipBasisPoints ?? 10_000,
          ),
        })),
      }
    : {}),
});

export const financeAssetService = {
  ...balanceSheetService,
  async create(req) {
    return withOwnershipValues(await balanceSheetService.create(req));
  },
  async update(req) {
    return withOwnershipValues(await balanceSheetService.update(req));
  },
  async addValuation(req) {
    const valuation = await balanceSheetService.addValuation(req);
    const { tenantId } = requestContext(req);
    const asset = await financeBalanceSheetRepository.findAssetByTenantAndId(
      tenantId,
      req.params?.assetId,
    );
    if (!asset) throw financeError(404, 'FINANCE_ASSET_NOT_FOUND');
    return {
      ...valuation,
      ownedValueMinor: applyOwnershipShare(
        valuation.valueMinor,
        asset.ownershipBasisPoints ?? 10_000,
      ),
    };
  },
  async list(req, options) {
    const result = await balanceSheetService.list(req, options);
    return {
      ...result,
      assets: result.assets.map(withOwnershipValues),
    };
  },
};
