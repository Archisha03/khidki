// Small TTL cache: DynamoDB when TABLE is set, process memory otherwise.
const memory = new Map();
let client;

async function dynamo() {
  if (!client) {
    const sdk = await import('@aws-sdk/client-dynamodb');
    client = { sdk, db: new sdk.DynamoDBClient({}) };
  }
  return client;
}

const now = () => Math.floor(Date.now() / 1000);

/** Return the cached value, or compute and store it. Cache failures never break a request. */
export async function cached(key, ttlSeconds, compute) {
  const TableName = process.env.TABLE;
  const hit = memory.get(key);
  if (hit && hit.expires > now()) return hit.value;

  if (TableName) {
    try {
      const { sdk, db } = await dynamo();
      const { Item } = await db.send(new sdk.GetItemCommand({ TableName, Key: { pk: { S: key } } }));
      // DynamoDB removes expired items lazily, so check the TTL ourselves.
      if (Item && Number(Item.expires.N) > now()) {
        const value = JSON.parse(Item.value.S);
        memory.set(key, { value, expires: Number(Item.expires.N) });
        return value;
      }
    } catch (err) {
      console.warn('cache read failed', err.name);
    }
  }

  const value = await compute();
  const expires = now() + ttlSeconds;
  if (memory.size > 500) memory.clear();
  memory.set(key, { value, expires });
  if (TableName) {
    try {
      const { sdk, db } = await dynamo();
      await db.send(new sdk.PutItemCommand({
        TableName,
        Item: { pk: { S: key }, value: { S: JSON.stringify(value) }, expires: { N: String(expires) } },
      }));
    } catch (err) {
      console.warn('cache write failed', err.name);
    }
  }
  return value;
}
