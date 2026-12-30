import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListDeadLettersDto {
  @ApiPropertyOptional({ enum: ['pending', 'replayed', 'purged', 'resolved'] })
  @IsOptional()
  @IsIn(['pending', 'replayed', 'purged', 'resolved'])
  status?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class SimulateFailureDto {
  @ApiPropertyOptional({ description: 'Error text of the test failure' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
