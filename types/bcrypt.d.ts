// `bcrypt` ships no type declarations of its own, and TypeScript is in strict
// mode, so the import needs a shape from somewhere.
//
// This is a deliberately minimal stand-in covering only the calls this project
// makes. If you would rather use the maintained definitions, run
//   npm i -D @types/bcrypt
// and delete this file — nothing else needs to change.

declare module "bcrypt" {
  interface Bcrypt {
    hash(data: string | Buffer, saltOrRounds: string | number): Promise<string>;
    hashSync(data: string | Buffer, saltOrRounds: string | number): string;
    compare(data: string | Buffer, encrypted: string): Promise<boolean>;
    compareSync(data: string | Buffer, encrypted: string): boolean;
    genSalt(rounds?: number): Promise<string>;
    genSaltSync(rounds?: number): string;
    getRounds(encrypted: string): number;
  }

  const bcrypt: Bcrypt;
  export = bcrypt;
}
