import { config } from './config.js';
import { prisma } from './lib/db.js';
import { createApp } from './app.js';
import { createQueue } from './services/queue.js';
import { processImage } from './services/imageProcessor.js';
import { warmUpFaceModel } from './services/validators/faces.js';

const queue = createQueue(processImage, { concurrency: config.queueConcurrency });
const app = createApp({ queue });

async function start() {
  await prisma.$connect();
  await warmUpFaceModel();

  // Recover from crashes/restarts: anything still PROCESSING never finished.
  const stuck = await prisma.image.findMany({ where: { status: 'PROCESSING' }, select: { id: true } });
  stuck.forEach(({ id }) => queue.enqueue(id));
  if (stuck.length) console.log(`Re-queued ${stuck.length} unfinished image(s)`);

  const server = app.listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port} (storage: ${config.storage.driver})`);
  });

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start', err);
  process.exit(1);
});
