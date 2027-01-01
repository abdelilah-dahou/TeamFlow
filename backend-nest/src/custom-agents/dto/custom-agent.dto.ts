import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { withoutNul } from '../../engine/safety/text-safety.js';

/** Spaces around a text never count, so a name of spaces only is an empty one. */
const Trimmed = () => Transform(({ value }) => (typeof value === 'string' ? withoutNul(value).trim() : value));

export class CreateCustomAgentDto {
  @ApiProperty({ example: 'Release Notes Writer' })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'Writes release notes from finished tickets' })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @ApiProperty({ example: 'Summarize the change for users in three bullet points.' })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  instructions!: string;

  @ApiPropertyOptional({ description: "May write files to the project's own repository" })
  @IsOptional()
  @IsBoolean()
  can_write_code?: boolean;
}

export class UpdateCustomAgentDto extends PartialType(CreateCustomAgentDto) {
  @ApiPropertyOptional({ description: 'Turn the agent on or off' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
