import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CreateEmployeeResult, EmployeeDto } from '@theetiptop-contest/shared';

import type { AuthenticatedUser } from '../../common/auth-context.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CreateEmployeeDto } from './dto/create-employee.dto.js';
import { StaffService } from './staff.service.js';

/**
 * La gestion des employés, réservée à l'administrateur.
 *
 * `@Roles('ADMIN')` au niveau de la classe, et non `('ADMIN', 'EMPLOYEE')` comme sur
 * `EmployeeController` : un employé ne recrute pas. Il n'y a pas de hiérarchie implicite
 * entre les rôles dans ce projet -- voir `roles.guard.ts` -- donc chaque contrôleur
 * déclare exactement qui entre.
 */
@ApiTags('admin')
@ApiCookieAuth('better-auth.session_token')
@Roles('ADMIN')
@Controller('admin/employees')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @ApiOperation({
    summary: 'Les employés de boutique',
    description:
      'La liste sert au back-office à montrer qui existe déjà, et à éviter qu’un administrateur crée deux fois la même personne.',
  })
  list(): Promise<EmployeeDto[]> {
    return this.staff.list();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Créer un employé de boutique',
    description: [
      'Crée le compte et son identifiant de connexion, puis le rattache à une boutique.',
      '',
      '**Le mot de passe initial est renvoyé dans cette réponse, et nulle part ailleurs.** Aucun fournisseur de courriel n’est présent dans la pile, donc rien ne peut l’envoyer à l’intéressé : l’administrateur le lit à l’écran et le transmet. Un appel ultérieur ne le redonnera pas, Better Auth n’en conserve que le haché.',
      '',
      'Il est **généré** et non saisi : un humain qui choisit les mots de passe de son équipe écrit dix fois le même, et cette chaîne ouvre ensuite toutes les caisses.',
    ].join('\n'),
  })
  create(
    @Body() body: CreateEmployeeDto,
    @CurrentUser() admin: AuthenticatedUser
  ): Promise<CreateEmployeeResult> {
    return this.staff.create(body, admin.id);
  }
}
