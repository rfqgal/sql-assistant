import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { AiModule } from '@nestjs/ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AskModule } from './ask/ask.module.js';
import { DatabaseModule } from './database/database.module.js';
import { SchemaModule } from './schema/schema.module.js';
import { ValidatorModule } from './validator/validator.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // The model is whatever OpenAI-compatible endpoint .env points at (Ollama,
    // Groq, Gemini free tiers): tests and CI run without any key, on fakes.
    AiModule.forRootAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        models: {
          default: createOpenAICompatible({
            name: 'llm',
            baseURL: config.get<string>('LLM_BASE_URL') ?? '',
            apiKey: config.get<string>('LLM_API_KEY') ?? '',
            // Gemini's OpenAI-compat layer (and most others) accepts
            // json_schema responses; without this flag the model invents keys.
            supportsStructuredOutputs: true,
          })(config.get<string>('LLM_MODEL') ?? ''),
        },
        defaults: {
          timeout: '30s',
          retry: { attempts: 2, backoff: { delay: 500 } },
        },
      }),
    }),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'sql-assistant',
    }),
    DatabaseModule,
    SchemaModule,
    ValidatorModule,
    AskModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
  ],
})
export class AppModule {}
