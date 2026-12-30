import { config } from 'dotenv';
import { sendDueAlerts } from '@/application/notifications/alert-service';
import prisma from '@/infrastructure/db/prisma/client';

config();
try {
  const result = await sendDueAlerts();
  console.log(`Alertas procesadas: ${result.processed}`);
  for (const r of result.results) console.log(JSON.stringify(r));
} finally {
  await prisma.$disconnect();
}
