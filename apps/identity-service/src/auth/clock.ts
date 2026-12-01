import { Injectable } from '@nestjs/common';

/**
 * The service's idea of "now". Token lifetimes and the refresh grace (spec FR-011,
 * FR-012) are decided by it, never by the database clock, so tests can move time.
 */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
