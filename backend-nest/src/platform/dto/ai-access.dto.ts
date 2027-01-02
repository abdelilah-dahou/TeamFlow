import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class AiAccessDto {
  @ApiProperty({ description: 'Whether the agents of this workspace may use the AI keys of the platform' })
  @IsBoolean()
  ai_allowed!: boolean;
}
