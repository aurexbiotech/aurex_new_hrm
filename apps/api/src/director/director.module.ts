import { Module } from '@nestjs/common';
import { DirectorController } from './director.controller.ts';
import { DirectorService } from './director.service.ts';

@Module({
  controllers: [DirectorController],
  providers: [DirectorService],
  exports: [DirectorService],
})
export class DirectorModule {}
