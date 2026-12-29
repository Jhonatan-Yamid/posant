import 'dotenv/config';
import { closeDueSessions } from '@/application/cash/cash-session-service';
import prisma from '@/infrastructure/db/prisma/client';

try {
  const result = await closeDueSessions();
  console.log(`Cierre automático 05:00: ${result.closedCount} sesión(es) cerrada(s)`);
} finally {
  await prisma.$disconnect();
}
