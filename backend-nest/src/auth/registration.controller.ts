import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Public } from '../common/decorators/public.decorator.js';
import { passwordsAreOn, registrationIsOpen } from '../common/modes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LimitRequests } from '../rate-limit/limit-requests.js';
import { SIGN_IN_PER_ADDRESS } from '../rate-limit/rate-limits.js';
import { readInvitationLink } from './invitation-link.js';

class InvitationCodeDto {
  @ApiProperty({ description: 'The code from an invitation link' })
  @IsString()
  @Length(1, 100)
  code!: string;
}

/** What the web app needs to know before somebody has signed in. */
@ApiTags('auth')
@Controller('auth')
export class RegistrationController {
  constructor(private prisma: PrismaService) {}

  @Public()
  @Get('registration')
  @ApiOperation({ summary: 'Whether anybody may make an account ("open") or only with an invitation link ("invited"), and whether people may use a password or only Clerk' })
  mode() {
    return { registration: registrationIsOpen(process.env) ? 'open' : 'invited', password_sign_in: passwordsAreOn(process.env) };
  }

  @Public()
  @LimitRequests({ perAddress: SIGN_IN_PER_ADDRESS })
  @Post('invitation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Read the invitation behind a link, without using it' })
  async invitation(@Body() { code }: InvitationCodeDto) {
    const seat = await readInvitationLink(this.prisma, code, new Date());
    return { email: seat.user.email, workspace: seat.organization.name, role: seat.role };
  }
}
