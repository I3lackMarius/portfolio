import mongoose from 'mongoose';
import FinanceAccount from '../models/financeAccountSchema.js';
import FinanceAccountLink from './models/financeAccountLinkSchema.js';
import FinanceBankAuthorization from './models/financeBankAuthorizationSchema.js';
import FinanceBankConnection from './models/financeBankConnectionSchema.js';

const requireScope = (tenantId, id) => {
  if (!mongoose.isValidObjectId(tenantId) || !mongoose.isValidObjectId(id)) {
    throw new TypeError('Banking repository operations require tenant and resource IDs.');
  }
};

export const createBankingRepository = ({
  AuthorizationModel = FinanceBankAuthorization,
  ConnectionModel = FinanceBankConnection,
  AccountLinkModel = FinanceAccountLink,
  AccountModel = FinanceAccount,
} = {}) => ({
  createAuthorization(value, session) {
    return new AuthorizationModel(value).save({ session });
  },

  findAuthorizationByStateHash(stateHash) {
    return AuthorizationModel.findOne({ stateHash }).select('+stateHash').lean();
  },

  claimAuthorization({ id, tenantId, userId, now }) {
    requireScope(tenantId, id);
    return AuthorizationModel.findOneAndUpdate(
      {
        _id: id,
        tenantId,
        userId,
        status: 'pending',
        expiresAt: { $gt: now },
      },
      {
        $set: { status: 'processing', callbackClaimedAt: now },
      },
      { new: true, runValidators: true },
    )
      .select('+stateHash')
      .lean();
  },

  updateAuthorization({ id, tenantId, status, failureCode, now }, session) {
    requireScope(tenantId, id);
    return AuthorizationModel.updateOne(
      { _id: id, tenantId, status: { $in: ['pending', 'processing'] } },
      {
        $set: {
          status,
          ...(failureCode ? { failureCode } : {}),
          ...(status === 'authorized' || status === 'cancelled'
            ? { completedAt: now }
            : {}),
        },
      },
      { session, runValidators: true },
    );
  },

  completeAuthorization({ id, tenantId, now }, session) {
    requireScope(tenantId, id);
    return AuthorizationModel.updateOne(
      { _id: id, tenantId, status: 'processing' },
      { $set: { status: 'authorized', completedAt: now } },
      { session, runValidators: true },
    );
  },

  createConnection(value, session) {
    return new ConnectionModel(value).save({ session });
  },

  findConnectionByTenantAndId(tenantId, connectionId, { session } = {}) {
    requireScope(tenantId, connectionId);
    return ConnectionModel.findOne({ _id: connectionId, tenantId })
      .select('+providerSession +providerSessionDigest')
      .session(session ?? null)
      .exec();
  },

  listConnectionsByTenant(tenantId) {
    if (!mongoose.isValidObjectId(tenantId)) {
      throw new TypeError('Banking repository operations require a tenant ID.');
    }
    return ConnectionModel.find({ tenantId })
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  },

  updateConnection({ id, tenantId, changes }, session) {
    requireScope(tenantId, id);
    const set = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    );
    const unset = Object.fromEntries(
      Object.entries(changes)
        .filter(([, value]) => value === undefined)
        .map(([key]) => [key, 1]),
    );
    return ConnectionModel.findOneAndUpdate(
      { _id: id, tenantId },
      {
        ...(Object.keys(set).length > 0 ? { $set: set } : {}),
        ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
      },
      { new: true, session, runValidators: true },
    )
      .select('+providerSession +providerSessionDigest')
      .exec();
  },

  createAccountLink(value, session) {
    return new AccountLinkModel(value).save({ session });
  },

  findAccountLinkByTenantAndId(tenantId, connectionId, accountLinkId, { session } = {}) {
    requireScope(tenantId, connectionId);
    requireScope(tenantId, accountLinkId);
    return AccountLinkModel.findOne({
      _id: accountLinkId,
      tenantId,
      connectionId,
    })
      .select('+providerAccountUid')
      .session(session ?? null)
      .exec();
  },

  updateAccountLink({ tenantId, connectionId, accountLinkId, changes }, session) {
    requireScope(tenantId, connectionId);
    requireScope(tenantId, accountLinkId);
    const set = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    );
    const unset = Object.fromEntries(
      Object.entries(changes)
        .filter(([, value]) => value === undefined)
        .map(([key]) => [key, 1]),
    );
    return AccountLinkModel.findOneAndUpdate(
      { _id: accountLinkId, tenantId, connectionId },
      {
        ...(Object.keys(set).length > 0 ? { $set: set } : {}),
        ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
      },
      { new: true, session, runValidators: true },
    ).exec();
  },

  listAccountLinksByTenantAndConnection(tenantId, connectionId) {
    requireScope(tenantId, connectionId);
    return AccountLinkModel.find({ tenantId, connectionId })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  },

  findPriorAccountLinksByIdentityDigests({
    tenantId,
    provider,
    digests,
    excludeConnectionId,
    session,
  }) {
    if (!mongoose.isValidObjectId(tenantId)) {
      throw new TypeError('Banking repository operations require a tenant ID.');
    }
    if (excludeConnectionId) requireScope(tenantId, excludeConnectionId);
    return AccountLinkModel.find({
      tenantId,
      provider,
      ...(excludeConnectionId
        ? { connectionId: { $ne: excludeConnectionId } }
        : {}),
      'primaryIdentityDigests.digest': { $in: digests },
      status: { $in: ['linked', 'excluded', 'superseded', 'revoked'] },
    })
      .sort({ updatedAt: -1, _id: -1 })
      .session(session ?? null)
      .lean();
  },

  findFinanceAccountByTenantAndId(tenantId, financeAccountId, { session } = {}) {
    requireScope(tenantId, financeAccountId);
    return AccountModel.findOne({ _id: financeAccountId, tenantId })
      .session(session ?? null)
      .lean();
  },

  updateAccountLinksByTenantAndConnection(
    { tenantId, connectionId, status },
    session,
  ) {
    requireScope(tenantId, connectionId);
    return AccountLinkModel.updateMany(
      { tenantId, connectionId, status: { $in: ['linked', 'unlinked'] } },
      { $set: { status } },
      { session, runValidators: true },
    );
  },

  findOtherLinkedAccountLink({
    tenantId,
    financeAccountId,
    excludeAccountLinkId,
    session,
  }) {
    requireScope(tenantId, financeAccountId);
    if (excludeAccountLinkId) requireScope(tenantId, excludeAccountLinkId);
    return AccountLinkModel.findOne({
      tenantId,
      financeAccountId,
      status: 'linked',
      ...(excludeAccountLinkId ? { _id: { $ne: excludeAccountLinkId } } : {}),
    })
      .session(session ?? null)
      .exec();
  },

  findAccountLinkByTenantAndFinanceAccount({
    tenantId,
    financeAccountId,
    session,
  }) {
    requireScope(tenantId, financeAccountId);
    return AccountLinkModel.findOne({
      tenantId,
      financeAccountId,
      status: { $in: ['linked', 'excluded'] },
    })
      .session(session ?? null)
      .exec();
  },

  findLinkedAccountLinkByTenantAndFinanceAccount({
    tenantId,
    financeAccountId,
    excludeConnectionId,
    session,
  }) {
    requireScope(tenantId, financeAccountId);
    if (excludeConnectionId) requireScope(tenantId, excludeConnectionId);
    return AccountLinkModel.findOne({
      tenantId,
      financeAccountId,
      status: 'linked',
      ...(excludeConnectionId
        ? { connectionId: { $ne: excludeConnectionId } }
        : {}),
    })
      .session(session ?? null)
      .exec();
  },

  countAccountLinksByTenantAndConnection(tenantId, connectionId) {
    requireScope(tenantId, connectionId);
    return AccountLinkModel.countDocuments({ tenantId, connectionId });
  },
});

export const financeBankingRepository = createBankingRepository();
