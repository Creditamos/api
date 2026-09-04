import { type CustomDecorator, SetMetadata } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../metadata/public.metadata';

export function IsPublic(): CustomDecorator<string> {
  return SetMetadata(IS_PUBLIC_KEY, true);
}
