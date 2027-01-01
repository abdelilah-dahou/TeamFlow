import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'user@company.example' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'SecurePassword123!' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ example: 'Tech Lead' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'The code of an invitation link: the account joins the workspace that invited it' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  invitation?: string;

  @ApiPropertyOptional({ example: 'TeamFlow HQ' })
  @IsOptional()
  @IsString()
  organization_name?: string;
}
