import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CustomerPersonalKundliDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsIn(['MALE', 'FEMALE', 'OTHER']) gender!: string;
  @IsString() @MinLength(1) @MaxLength(200) birthPlace!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) dob!: string;
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/) tob!: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lon!: number;
  @Type(() => Number) @IsNumber() @Min(-12) @Max(14) timezone!: number;
  @IsOptional() @IsString() @MaxLength(100) timezoneName?: string;
  @IsOptional()
  @IsIn([
    'en',
    'hi',
    'bn',
    'ta',
    'te',
    'mr',
    'gu',
    'kn',
    'ml',
    'pa',
    'es',
    'fr',
    'de',
    'pt',
    'it',
    'ja',
    'ko',
    'zh',
    'ar',
    'ru',
  ])
  lang?: string;
  @IsBoolean() @Equals(true) consent!: boolean;
}

export class CustomerPersonalInterpretationDto {
  @IsBoolean()
  @Equals(true)
  accepted!: boolean;
}
