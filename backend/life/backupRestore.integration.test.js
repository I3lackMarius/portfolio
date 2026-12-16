import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import test from 'node:test';

const { BSON, MongoClient, ObjectId } = mongoose.mongo;

test('isolated logical snapshot restores synthetic BSON data and indexes into a separate database', { timeout: 180_000 }, async () => {
  const mongo = await MongoMemoryServer.create({
    binary: { version: '7.0.14' },
    instance: { dbName: 'life2_p11_restore_source' },
  });
  const client = new MongoClient(mongo.getUri());
  try {
    await client.connect();
    const source = client.db('life2_p11_restore_source');
    const target = client.db('life2_p11_restore_target');
    const tenantId = new ObjectId();
    const userId = new ObjectId();
    const accountId = new ObjectId();
    const fixtures = {
      tenants: [{ _id: tenantId, name: 'Synthetic workspace' }],
      financeaccounts: [{ _id: accountId, tenantId, currency: 'EUR', openingBalanceMinor: 100000 }],
      financetransactions: [{ _id: new ObjectId(), tenantId, accountId, amountMinor: -12500, bookingDate: '2025-03-08' }],
      journalentries: [{ _id: new ObjectId(), tenantId, userId, journalDate: '2025-03-08', wellbeing: { waterLiters: 2.2 }, updatedAt: new Date('2025-03-08T12:00:00Z') }],
    };
    for (const [name, documents] of Object.entries(fixtures)) {
      await source.collection(name).insertMany(documents);
    }
    await source.collection('journalentries').createIndex(
      { tenantId: 1, userId: 1, journalDate: 1 }, { name: 'personal_day', unique: true },
    );

    const snapshot = [];
    for (const { name } of await source.listCollections({}, { nameOnly: true }).toArray()) {
      const collection = source.collection(name);
      snapshot.push({
        name,
        documents: await collection.find().toArray(),
        indexes: (await collection.listIndexes().toArray()).filter((index) => index.name !== '_id_'),
      });
    }
    const archive = BSON.EJSON.stringify(snapshot, { relaxed: false });
    for (const { name, documents, indexes } of BSON.EJSON.parse(archive, { relaxed: false })) {
      await target.createCollection(name);
      if (documents.length) await target.collection(name).insertMany(documents);
      for (const index of indexes) {
        await target.collection(name).createIndex(index.key, { name: index.name, unique: index.unique });
      }
    }

    for (const [name, documents] of Object.entries(fixtures)) {
      assert.equal(await target.collection(name).countDocuments(), documents.length);
      const restored = await target.collection(name).findOne({ _id: documents[0]._id });
      assert.equal(BSON.EJSON.stringify(restored, { relaxed: false }), BSON.EJSON.stringify(documents[0], { relaxed: false }));
    }
    const ledger = await target.collection('financetransactions').findOne({ tenantId, accountId });
    assert.equal(Number(ledger.amountMinor), -12500);
    assert.ok((await target.collection('journalentries').listIndexes().toArray())
      .some((index) => index.name === 'personal_day' && index.unique));
  } finally {
    await client.close();
    await mongo.stop();
  }
});
