import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateEmployeeInput } from '@theetiptop-contest/shared';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Ce qu'un administrateur peut changer sur un employé déjà créé.
 *
 * WHY EVERY FIELD IS OPTIONAL.
 *
 * The form sends only what changed. Requiring all four would mean a rename carries the
 * current email and store back to the server, and two administrators editing the same
 * employee would silently overwrite each other's change rather than each applying theirs.
 *
 * WHY THERE IS STILL NO PASSWORD FIELD.
 *
 * Resetting one is its own route, and it generates. An administrator who could type a
 * replacement would type the same one for the whole team, which is the hole the generated
 * password closes at creation.
 */
export class UpdateEmployeeDto implements UpdateEmployeeInput {
  @ApiPropertyOptional({ example: 'Sofia' })
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Le prénom ne peut pas être vide.' })
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Legrand' })
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Le nom ne peut pas être vide.' })
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional({
    example: 'sofia.legrand@theetiptop.fr',
    description:
      'L’identifiant de connexion. Le changer change ce que la personne saisit pour entrer ; son mot de passe, lui, reste valable.',
  })
  @IsOptional()
  @IsEmail({}, { message: 'L’adresse électronique est invalide.' })
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ description: 'La boutique de rattachement, pour une mutation.' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  storeId?: string;
}
