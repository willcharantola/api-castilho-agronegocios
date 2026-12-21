import { Module } from '@nestjs/common';
import { NegociosModule } from '../negocios/negocios.module';
import { PesagensBalancaoController } from './pesagens-balancao.controller';
import { PesagensBalancaoService } from './pesagens-balancao.service';

@Module({
  imports: [NegociosModule],
  controllers: [PesagensBalancaoController],
  providers: [PesagensBalancaoService],
})
export class PesagensBalancaoModule {}
