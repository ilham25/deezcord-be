import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { WebrtcModule } from './webrtc/webrtc.module';
import { ChannelsModule } from './channels/channels.module';

@Module({
  imports: [PrismaModule, WebrtcModule, ChannelsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
