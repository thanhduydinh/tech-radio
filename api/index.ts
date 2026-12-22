import type { IncomingMessage, ServerResponse } from 'node:http';
import buildApp from '../server/app.js';

const app = buildApp(); // tạo 1 lần, instance serverless được tái dùng giữa các request

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await app.ready();
  app.server.emit('request', req, res);
}
