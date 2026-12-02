import { appRead } from '@/lib/app-auth';
import { appInteractions } from '@/lib/app-catalog';
export const GET = (request: Request) => appRead(request, appInteractions);
