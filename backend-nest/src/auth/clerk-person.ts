import { UnauthorizedException } from '@nestjs/common';
import type { ClerkVerifiedUser } from './clerk.service.js';

/** The longest name and picture address an account can keep. */
const NAME = 150;
const PICTURE = 200;

/**
 * Clerk sends nothing to an address with "+clerk_test": with development keys anybody confirms it with a
 * code that Clerk publishes. So "verified" says nothing about whose address it is.
 */
const isTestAddress = (email: string) => email.slice(0, email.lastIndexOf('@')).toLowerCase().includes('+clerk_test');

/** A person as Clerk describes them, in the form an account can keep. */
export function acceptedPerson(person: ClerkVerifiedUser): ClerkVerifiedUser {
  if (isTestAddress(person.email)) throw new UnauthorizedException('This is a test address of Clerk, which anybody can use. Sign up with your own address');
  const { avatar_url: picture = '' } = person;
  return { ...person, name: [...person.name].slice(0, NAME).join(''), avatar_url: picture && picture.length <= PICTURE ? picture : undefined };
}
