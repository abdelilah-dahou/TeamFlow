import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCustomAgentDto {
  @ApiProperty({ example: 'Release Notes Writer' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'Writes release notes from finished tickets' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @ApiProperty({ example: 'Summarize the change for users in three bullet points.' })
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
