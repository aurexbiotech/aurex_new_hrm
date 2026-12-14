import { createApp } from './app.ts';
const app = await createApp();
await app.listen(Number(process.env.API_PORT ?? 4000), process.env.API_HOST ?? '127.0.0.1');
console.log('AUREX API listening.');
