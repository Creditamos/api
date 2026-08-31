import { InvalidAddressException } from '../errors';

export interface AddressProps {
  zipCode: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
}

export class Address {
  private readonly _zipCode: string;
  private readonly _street: string;
  private readonly _number: string;
  private readonly _complement?: string;
  private readonly _neighborhood: string;
  private readonly _city: string;
  private readonly _state: string;

  private constructor(props: AddressProps) {
    this._zipCode = props.zipCode;
    this._street = props.street;
    this._number = props.number;
    this._complement = props.complement;
    this._neighborhood = props.neighborhood;
    this._city = props.city;
    this._state = props.state;
  }

  public static create(props: AddressProps): Address {
    const cleanZipCode: string = props.zipCode ? props.zipCode.replace(/\D/g, '') : '';

    if (cleanZipCode.length !== 8) {
      throw new InvalidAddressException('Invalid ZIP code (CEP must have 8 digits)');
    }

    if (!props.street || props.street.trim().length === 0) {
      throw new InvalidAddressException('Street cannot be empty');
    }

    if (!props.number || props.number.trim().length === 0) {
      throw new InvalidAddressException('Number cannot be empty');
    }

    if (!props.neighborhood || props.neighborhood.trim().length === 0) {
      throw new InvalidAddressException('Neighborhood cannot be empty');
    }

    if (!props.city || props.city.trim().length === 0) {
      throw new InvalidAddressException('City cannot be empty');
    }

    const validStates: string[] = [
      'AC',
      'AL',
      'AP',
      'AM',
      'BA',
      'CE',
      'DF',
      'ES',
      'GO',
      'MA',
      'MT',
      'MS',
      'MG',
      'PA',
      'PB',
      'PR',
      'PE',
      'PI',
      'RJ',
      'RN',
      'RS',
      'RO',
      'RR',
      'SC',
      'SP',
      'SE',
      'TO',
    ];

    const normalizedState: string = props.state ? props.state.trim().toUpperCase() : '';

    if (!validStates.includes(normalizedState)) {
      throw new InvalidAddressException('Invalid state (UF)');
    }

    return new Address({
      zipCode: cleanZipCode,
      street: props.street.trim(),
      number: props.number.trim(),
      complement: props.complement ? props.complement.trim() : undefined,
      neighborhood: props.neighborhood.trim(),
      city: props.city.trim(),
      state: normalizedState,
    });
  }

  public get zipCode(): string {
    return this._zipCode;
  }

  public get formattedZipCode(): string {
    return `${this._zipCode.slice(0, 5)}-${this._zipCode.slice(5)}`;
  }

  public get street(): string {
    return this._street;
  }

  public get number(): string {
    return this._number;
  }

  public get complement(): string | undefined {
    return this._complement;
  }

  public get neighborhood(): string {
    return this._neighborhood;
  }

  public get city(): string {
    return this._city;
  }

  public get state(): string {
    return this._state;
  }

  public equals(other: Address): boolean {
    if (!other) return false;
    return (
      this._zipCode === other._zipCode &&
      this._street === other._street &&
      this._number === other._number &&
      this._complement === other._complement &&
      this._neighborhood === other._neighborhood &&
      this._city === other._city &&
      this._state === other._state
    );
  }

  public toString(): string {
    const comp: string = this._complement ? `, ${this._complement}` : '';
    return `${this._street}, ${this._number}${comp} - ${this._neighborhood}, ${this._city}/${this._state} - CEP: ${this.formattedZipCode}`;
  }

  public toJSON(): AddressProps {
    return {
      zipCode: this._zipCode,
      street: this._street,
      number: this._number,
      complement: this._complement,
      neighborhood: this._neighborhood,
      city: this._city,
      state: this._state,
    };
  }
}
