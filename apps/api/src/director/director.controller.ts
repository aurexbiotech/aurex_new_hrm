import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { directorDetailQuerySchema, directorQuerySchema } from '@aurex/contracts';
import { Permit } from '../auth.ts';
import { parse, type AuthRequest } from '../core.ts';
import { DirectorService } from './director.service.ts';

@Controller('director')
export class DirectorController {
  constructor(@Inject(DirectorService) private readonly director: DirectorService) {}

  @Get('overview')
  @Permit('director.read')
  overview(@Query() query: Record<string, string>, @Req() req: AuthRequest) {
    const parsed = parse(directorQuerySchema, query);
    return this.director.getOverview(req.actor, parsed);
  }

  @Get('shell-summary')
  @Permit('director.read')
  shellSummary(@Query() query: Record<string, string>, @Req() req: AuthRequest) {
    const parsed = parse(directorQuerySchema, query);
    return this.director.getOverview(req.actor, parsed);
  }

  @Get('employees')
  @Permit('director.read')
  employees(@Query() query: Record<string, string>, @Req() req: AuthRequest) {
    const parsed = parse(directorDetailQuerySchema, query);
    return this.director.getEmployeesAnalytics(req.actor, parsed);
  }

  @Get('distributors')
  @Permit('director.read')
  distributors(@Query() query: Record<string, string>, @Req() req: AuthRequest) {
    const parsed = parse(directorDetailQuerySchema, query);
    return this.director.getDistributorsAnalytics(req.actor, parsed);
  }
}
