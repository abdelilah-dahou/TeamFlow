import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsIn, IsInt, Min, IsOptional, IsString } from 'class-validator';

export class UpdateProjectDto {
  @ApiPropertyOptional({ example: 'NextGen Core System' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Updated project description' })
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
