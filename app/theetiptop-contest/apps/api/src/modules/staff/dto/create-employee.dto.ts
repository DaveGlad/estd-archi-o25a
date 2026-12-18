import { ApiProperty } from '@nestjs/swagger';
import type { CreateEmployeeInput } from '@theetiptop-contest/shared';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Ce que l'administrateur saisit pour créer un employé.
 *
 * WHY THERE IS NO PASSWORD FIELD.
 *
 * The server generates it. An administrator filling this form for ten people invents
 * "Boutique2026" ten times, and that one string then opens every till. The generated
 * password comes back in the response, once, for the administrator to read out.
 *
 * WHY THE STORE IS REQUIRED WHILE THE COLUMN IS NULLABLE.
 *
 * `User.storeId` is optional because a customer has none. An employee without one cannot
 * do the single thing the role exists for: hand a prize over in a shop, which is recorded
 * against a store. Letting the form create one would produce an account that signs in and
 * can do nothing, and the error would surface at the till rather than here.
 */
export class CreateEmployeeDto implements CreateEmployeeInput {
  @ApiProperty({ example: 'sofia.legrand@theetiptop.fr' })
  @IsEmail({}, { message: 'L’adresse électronique est invalide.' })
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: 'Sofia' })
  @IsString()
  @MinLength(1, { message: 'Le prénom est obligatoire.' })
  @MaxLength(80)
  firstName!: string;

  @ApiProperty({ example: 'Legrand' })
  @IsString()
  @MinLength(1, { message: 'Le nom est obligatoire.' })
  @MaxLength(80)
  lastName!: string;

  @ApiProperty({ description: 'La boutique de rattachement.' })
  @IsString()
  @MinLength(1, { message: 'La boutique est obligatoire.' })
  storeId!: string;
}
