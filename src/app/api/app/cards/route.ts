import { appRead } from '@/lib/app-auth';
import { appCards } from '@/lib/app-catalog';
export const GET = (request: Request) => appRead(request, appCards);
