import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { ChannelType, PrismaClient } from '@prisma/client';

const adapter = new PrismaBetterSqlite3(
  {
    url: 'file:./prisma/dev.db',
  },
  { timestampFormat: 'unixepoch-ms' },
);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Starting seed...');
  await prisma.channel.deleteMany();

  const channels = ['general', 'nongkrong', 'miscellaneous'];
  console.log('Creating channels...');
  await prisma.channel.createMany({
    data: channels.map((channel) => ({
      name: channel,
      type: ChannelType.VOICE,
    })),
  });

  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
