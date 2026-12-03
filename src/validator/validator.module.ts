import { Module } from '@nestjs/common';
import { SqlValidatorService } from './sql-validator.service.js';

@Module({
  providers: [SqlValidatorService],
  exports: [SqlValidatorService],
})
export class ValidatorModule {}
