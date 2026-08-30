import { InvalidEmailException } from '../errors';

export class Email {
  private static readonly REGEX: RegExp =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

  private readonly _value: string;

  private constructor(value: string) {
    this._value = value;
  }

  public get value(): string {
    return this._value;
  }

  public static create(input: string): Email {
    const normalized: string = input.trim().toLowerCase();

    if (normalized.length === 0) {
      throw new InvalidEmailException('Email cannot be empty');
    }

    if (normalized.length > 255) {
      throw new InvalidEmailException('Email exceeds maximum length of 255 characters');
    }

    if (!Email.REGEX.test(normalized)) {
      throw new InvalidEmailException('Invalid email format');
    }

    return new Email(normalized);
  }

  public getValue(): string {
    return this._value;
  }

  public getDomain(): string {
    const atIndex: number = this._value.indexOf('@');
    return this._value.substring(atIndex + 1);
  }

  public getLocalPart(): string {
    const atIndex: number = this._value.indexOf('@');
    return this._value.substring(0, atIndex);
  }

  public equals(other: Email): boolean {
    return this._value === other._value;
  }

  public toString(): string {
    return this._value;
  }

  public toJSON(): string {
    return this._value;
  }
}
