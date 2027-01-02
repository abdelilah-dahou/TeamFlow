import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ example: 'engineer@company.example' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'InitialPass123!' })
  @IsNotEmpty()
  @IsString()
  password!: string;

  @ApiPropertyOptional({ example: 'Senior Engineer' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'backend' })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ example: 'active', enum: ['active', 'offline', 'pending', 'disabled'] })
  @IsOptional()
  @IsIn(['active', 'offline', 'pending', 'disabled'])
  user_status?: string;
}
