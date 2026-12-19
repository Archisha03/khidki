// Runs the Lambda handler behind a plain HTTP server.
import { createServer } from 'node:http';
import { handler } from '../src/handler.js';

const port = Number(process.env.PORT ?? 3000);
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const out = await handler({ rawPath: url.pathname, queryStringParameters: Object.fromEntries(url.searchParams) });
  res.writeHead(out.statusCode, out.headers).end(out.body);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
