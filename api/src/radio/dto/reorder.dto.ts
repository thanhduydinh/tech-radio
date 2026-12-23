import { IsArray, IsUUID } from 'class-validator';

export class ReorderDto {
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];
}
