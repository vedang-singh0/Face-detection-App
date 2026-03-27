// server.js (CommonJS)
const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');
require('dotenv').config();

const app = express();
app.use(cors()); // allow requests from your frontend (dev)
app.use(express.json({ limit: '6mb' })); // allow JSON bodies (descriptors)

// DB connection
const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const client = new MongoClient(uri, { useNewUrlParser: true, useUnifiedTopology: true });

async function cosineSimilarity01(a, b) {
  // cosine similarity -> map to 0..1
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  const cos = dot / (Math.sqrt(na) * Math.sqrt(nb));
  // map to 0..1
  return (cos + 1) / 2;
}

async function main() {
  await client.connect();
  const db = client.db(process.env.DB_NAME || 'faceDB');
  const users = db.collection('users');

  // Save descriptor for userId (upsert)
  app.post('/api/save', async (req, res) => {
    const { userId, descriptor, image } = req.body;
    if (!userId || !descriptor) return res.status(400).json({ error: 'Missing userId or descriptor' });
    // descriptor should be an array of numbers
    await users.updateOne(
      { userId },
      { $set: { userId, descriptor, image: image || null, updatedAt: new Date() } },
      { upsert: true }
    );
    res.json({ success: true });
  });

  // Get descriptor for a user
  app.get('/api/get/:userId', async (req, res) => {
    const doc = await users.findOne({ userId: req.params.userId }, { projection: { _id: 0 } });
    if (!doc) return res.status(404).json({ error: 'Not found' });
    res.json(doc);
  });

  // List users
  app.get('/api/list', async (req, res) => {
    const docs = await users.find({}, { projection: { _id: 0, userId: 1, updatedAt: 1 } }).toArray();
    res.json(docs);
  });

  // Match a descriptor against all stored descriptors (returns best match)
  app.post('/api/match', async (req, res) => {
    const { descriptor, threshold = 0.7 } = req.body;
    if (!descriptor) return res.status(400).json({ error: 'Missing descriptor' });

    const cursor = users.find({});
    let best = { userId: null, similarity: -1 };

    await cursor.forEach(doc => {
      if (!doc.descriptor || doc.descriptor.length !== descriptor.length) return;
      const sim = cosineSimilarity01(descriptor, doc.descriptor);
      if (sim > best.similarity) best = { userId: doc.userId, similarity: sim };
    });

    res.json({ match: best.userId, similarity: best.similarity, pass: best.similarity >= threshold });
  });

  // Optionally serve frontend static files (uncomment if you want to host client from same server)
  // app.use(express.static('public'));

  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`Backend listening on http://localhost:${port}`));
}

main().catch(err => { console.error(err); process.exit(1); });
