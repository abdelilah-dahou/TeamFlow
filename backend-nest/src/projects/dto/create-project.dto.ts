import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsInt,
  Min,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateProjectDto {
  @ApiProperty({ example: 'NextGen Core System' })
  @IsNotEmpty()
  @IsString()
  name!: string;

  @ApiPropertyOptional({
    example: 'Microservices migration and swarm agent integration',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'active', enum: ['active', 'on_hold', 'completed', 'archived'] })
  @IsOptional()
  @IsIn(['active', 'on_hold', 'completed', 'archived'])
  status?: string;

  @ApiPropertyOptional({ example: 'owner/repository' })
  @IsOptional()
  @IsString()
  github_repo?: string;

  @ApiPropertyOptional({ example: [1, 2], type: [Number] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  members?: number[];
}
