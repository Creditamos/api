import type { ClientPersonType } from '../entities/client-class.entity';

export interface ClientSubclassResponse {
  id: string;
  code: string;
  name: string;
  allowedPersonTypes: ClientPersonType[];
}

export interface ClientClassResponse {
  id: string;
  code: string;
  name: string;
  allowedPersonTypes: ClientPersonType[];
  subclasses: ClientSubclassResponse[];
}

export interface ClientSubgroupResponse {
  id: string;
  code: string;
  name: string;
}

export interface ClientGroupResponse {
  id: string;
  code: string;
  name: string;
  subgroups: ClientSubgroupResponse[];
}

export interface ClientClassificationsResponse {
  classes: ClientClassResponse[];
  groups: ClientGroupResponse[];
}
