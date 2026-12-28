import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Mỗi lần nhập sai mật khẩu admin là 1 dòng; đăng nhập đúng hoặc quá hạn khoá thì xoá
@Entity('login_failures')
@Index(['ipHash', 'createdAt'])
export class LoginFailure {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'ip_hash', type: 'char', length: 32 })
  ipHash!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
