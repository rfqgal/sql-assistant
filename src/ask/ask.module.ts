import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { SchemaModule } from '../schema/schema.module.js';
import { ValidatorModule } from '../validator/validator.module.js';
import { AskController } from './ask.controller.js';
import { AskService } from './ask.service.js';

@Module({
  imports: [DatabaseModule, SchemaModule, ValidatorModule],
  controllers: [AskController],
  providers: [AskService],
})
export class AskModule {}
