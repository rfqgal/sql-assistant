import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { askSchema, type Ask } from './ask.schemas.js';
import { AskService, type AskResult } from './ask.service.js';

@Controller('ask')
export class AskController {
  constructor(private readonly askService: AskService) {}

  @Post()
  @HttpCode(200)
  ask(@Body({ schema: askSchema }) body: Ask): Promise<AskResult> {
    return this.askService.ask(body.question);
  }
}
