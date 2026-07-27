import { Controller, Get } from '@nestjs/common';
import {
  CurrentUser,
  type CurrentUser as CurrentUserValue,
} from '../auth/current-user.js';

@Controller('me')
export class MeController {
  @Get()
  getMe(@CurrentUser() user: CurrentUserValue): { subject: string } {
    return { subject: user.subject };
  }
}
