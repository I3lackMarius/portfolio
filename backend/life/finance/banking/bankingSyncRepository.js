import mongoose from 'mongoose';
import FinanceBankBalanceSnapshot from './models/financeBankBalanceSnapshotSchema.js';
import FinanceBankReviewCandidate from './models/financeBankReviewCandidateSchema.js';
import FinanceBankSyncLease from './models/financeBankSyncLeaseSchema.js';
import FinanceBankSyncRun from './models/financeBankSyncRunSchema.js';

const requireScope = (tenantId, ...ids) => {
  if (
    !mongoose.isValidObjectId(tenantId) ||
    ids.some((id) => !mongoose.isValidObjectId(id))
  ) {
    throw new TypeError('Bank sync operations require tenant and resource IDs.');
  }
};

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const createBankingSyncRepository = ({
  RunModel = FinanceBankSyncRun,
  LeaseModel = FinanceBankSyncLease,
  SnapshotModel = FinanceBankBalanceSnapshot,
  CandidateModel = FinanceBankReviewCandidate,
} = {}) => ({
  createRun(data, session) {
    requireScope(
      data.tenantId,
      data.connectionId,
      data.accountLinkId,
      data.financeAccountId,
    );
    return new RunModel(data).save({ session });
  },

  findRunByTenantAndId(tenantId, runId, { session } = {}) {
    requireScope(tenantId, runId);
    return withSession(RunModel.findOne({ _id: runId, tenantId }), session).exec();
  },

  findRunByIdempotencyKey(
    tenantId,
    accountLinkId,
    idempotencyKeyHash,
    { session } = {},
  ) {
    requireScope(tenantId, accountLinkId);
    return withSession(
      RunModel.findOne({ tenantId, accountLinkId, idempotencyKeyHash }),
      session,
    ).exec();
  },

  updateRun(tenantId, runId, changes, { session } = {}) {
    requireScope(tenantId, runId);
    return withSession(
      RunModel.findOneAndUpdate(
        { _id: runId, tenantId },
        { $set: changes },
        { new: true, runValidators: true, session },
      ),
      session,
    ).exec();
  },

  findLatestCompletedRun(tenantId, accountLinkId, { session } = {}) {
    requireScope(tenantId, accountLinkId);
    return withSession(
      RunModel.findOne({
        tenantId,
        accountLinkId,
        status: 'completed',
        completedAt: { $type: 'date' },
      }).sort({ completedAt: -1, _id: -1 }),
      session,
    ).exec();
  },

  listRuns(
    tenantId,
    connectionId,
    accountLinkId,
    { limit = 20, cursor } = {},
  ) {
    requireScope(tenantId, connectionId, accountLinkId);
    if (cursor) requireScope(tenantId, cursor);
    return RunModel.find({
      tenantId,
      connectionId,
      accountLinkId,
      ...(cursor ? { _id: { $lt: cursor } } : {}),
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();
  },

  async acquireLease(
    tenantId,
    accountLinkId,
    runId,
    now,
    leaseDurationMs,
    { session } = {},
  ) {
    requireScope(tenantId, accountLinkId, runId);
    return withSession(
      LeaseModel.findOneAndUpdate(
        {
          tenantId,
          accountLinkId,
          $or: [{ expiresAt: { $lte: now } }, { runId }],
        },
        {
          $set: {
            runId,
            expiresAt: new Date(now.getTime() + leaseDurationMs),
          },
          $inc: { fencingToken: 1 },
          $setOnInsert: { tenantId, accountLinkId },
        },
        { new: true, upsert: true, runValidators: true, session },
      ),
      session,
    ).exec();
  },

  renewLease(
    tenantId,
    accountLinkId,
    runId,
    fencingToken,
    now,
    leaseDurationMs,
    { session } = {},
  ) {
    requireScope(tenantId, accountLinkId, runId);
    return withSession(
      LeaseModel.findOneAndUpdate(
        {
          tenantId,
          accountLinkId,
          runId,
          fencingToken,
          expiresAt: { $gt: now },
        },
        { $set: { expiresAt: new Date(now.getTime() + leaseDurationMs) } },
        { new: true, runValidators: true, session },
      ),
      session,
    ).exec();
  },

  hasCurrentLease(tenantId, accountLinkId, runId, fencingToken, now, session) {
    requireScope(tenantId, accountLinkId, runId);
    return withSession(
      LeaseModel.exists({
        tenantId,
        accountLinkId,
        runId,
        fencingToken,
        expiresAt: { $gt: now },
      }),
      session,
    );
  },

  releaseLease(tenantId, accountLinkId, runId, fencingToken, now, session) {
    requireScope(tenantId, accountLinkId, runId);
    return LeaseModel.updateOne(
      { tenantId, accountLinkId, runId, fencingToken },
      { $set: { expiresAt: now } },
      { session },
    );
  },

  createSnapshots(snapshots, session) {
    if (snapshots.length === 0) return Promise.resolve([]);
    requireScope(
      snapshots[0].tenantId,
      snapshots[0].connectionId,
      snapshots[0].accountLinkId,
      snapshots[0].financeAccountId,
      snapshots[0].syncRunId,
    );
    return SnapshotModel.insertMany(snapshots, {
      session,
      ordered: true,
    });
  },

  listSnapshots(tenantId, financeAccountId, { limit = 20 } = {}) {
    requireScope(tenantId, financeAccountId);
    return SnapshotModel.find({ tenantId, financeAccountId })
      .sort({ capturedAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();
  },

  latestSnapshotsByAccount(tenantId, financeAccountId) {
    requireScope(tenantId, financeAccountId);
    return SnapshotModel.aggregate([
      { $match: { tenantId: new mongoose.Types.ObjectId(tenantId), financeAccountId: new mongoose.Types.ObjectId(financeAccountId) } },
      { $sort: { capturedAt: -1, _id: -1 } },
      {
        $group: {
          _id: { balanceType: '$balanceType', currency: '$currency' },
          snapshot: { $first: '$$ROOT' },
        },
      },
      { $replaceRoot: { newRoot: '$snapshot' } },
    ]);
  },

  createCandidate(data, session) {
    requireScope(
      data.tenantId,
      data.connectionId,
      data.accountLinkId,
      data.financeAccountId,
      data.syncRunId,
    );
    return new CandidateModel(data).save({ session });
  },

  findCandidateByKey(
    tenantId,
    accountLinkId,
    candidateKeyVersion,
    candidateKeyDigest,
    { session } = {},
  ) {
    requireScope(tenantId, accountLinkId);
    return withSession(
      CandidateModel.findOne({
        tenantId,
        accountLinkId,
        candidateKeyVersion,
        candidateKeyDigest,
      }),
      session,
    ).exec();
  },

  findCandidateByEntryReferenceDigests(
    tenantId,
    accountLinkId,
    digests,
    { session } = {},
  ) {
    requireScope(tenantId, accountLinkId);
    if (!digests.length) return Promise.resolve(null);
    return withSession(
      CandidateModel.findOne({
        tenantId,
        accountLinkId,
        entryReferenceDigests: {
          $elemMatch: {
            $or: digests.map(({ keyVersion, digest }) => ({
              keyVersion,
              digest,
            })),
          },
        },
      }),
      session,
    ).exec();
  },

  findCandidateByTenantAndId(tenantId, candidateId, { session } = {}) {
    requireScope(tenantId, candidateId);
    return withSession(
      CandidateModel.findOne({ _id: candidateId, tenantId }),
      session,
    ).exec();
  },

  findPendingByTransactionIdDigests(
    tenantId,
    accountLinkId,
    digests,
    { session } = {},
  ) {
    requireScope(tenantId, accountLinkId);
    if (!digests.length) return Promise.resolve([]);
    return withSession(
      CandidateModel.find({
        tenantId,
        accountLinkId,
        kind: 'pending',
        status: 'pending',
        temporaryTransactionIdDigests: {
          $elemMatch: {
            $or: digests.map(({ keyVersion, digest }) => ({
              keyVersion,
              digest,
            })),
          },
        },
      }),
      session,
    ).exec();
  },

  listCandidates(
    tenantId,
    {
      connectionId,
      accountLinkId,
      status = 'pending',
      limit = 50,
      cursor,
    } = {},
  ) {
    requireScope(tenantId, connectionId);
    if (accountLinkId) requireScope(tenantId, accountLinkId);
    if (cursor) requireScope(tenantId, cursor);
    return CandidateModel.find({
      tenantId,
      connectionId,
      ...(accountLinkId ? { accountLinkId } : {}),
      ...(status ? { status } : {}),
      ...(cursor ? { _id: { $lt: cursor } } : {}),
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();
  },

  observeCandidate({
    tenantId,
    accountLinkId,
    candidateKeyVersion,
    candidateKeyDigest,
    insert,
    updates = {},
    observedAt,
    session,
  }) {
    requireScope(tenantId, accountLinkId, insert.connectionId, insert.syncRunId);
    return withSession(
      CandidateModel.findOneAndUpdate(
        { tenantId, accountLinkId, candidateKeyVersion, candidateKeyDigest },
        {
          $setOnInsert: insert,
          $set: {
            lastSeenAt: observedAt,
            latestSyncRunId: insert.syncRunId,
            ...updates,
          },
          $inc: { observationCount: 1 },
        },
        {
          upsert: true,
          new: true,
          runValidators: true,
          setDefaultsOnInsert: false,
          session,
        },
      ),
      session,
    ).exec();
  },

  updateCandidate(tenantId, candidateId, changes, { session } = {}) {
    requireScope(tenantId, candidateId);
    return withSession(
      CandidateModel.findOneAndUpdate(
        { _id: candidateId, tenantId, status: 'pending' },
        { $set: changes },
        { new: true, runValidators: true, session },
      ),
      session,
    ).exec();
  },
});

export const financeBankingSyncRepository = createBankingSyncRepository();
