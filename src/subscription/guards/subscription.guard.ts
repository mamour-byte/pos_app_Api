import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from '@nestjs/common';
import { SubscriptionService } from '../subscription.service';

@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = req.user;

    const status = await this.subscriptionService.checkSubscriptionStatus(
      user.companyId,
    );

    if (!status.isActive) {
      throw new ForbiddenException(
        'Votre abonnement est expiré ou inexistant.',
      );
    }

    return true;
  }
}
