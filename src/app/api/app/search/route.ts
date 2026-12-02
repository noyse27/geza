import { appRead } from '@/lib/app-auth';
import { appSearch } from '@/lib/app-catalog';
export const GET = (request: Request) => appRead(request, appSearch);
