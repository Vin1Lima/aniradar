-- Limite de tamanho por tipo de dado de cada conta: qualquer pessoa pode criar conta, e sem limite uma
-- só poderia encher o banco. A lista cabe milhares de títulos em 1 MB; os outros tipos já são cortados
-- pelo app e ficam bem abaixo de 256 KB.
-- "not valid": vale para o que for gravado daqui em diante, sem conferir nem mudar o que já existe.

alter table public.user_data add constraint user_data_size_check
  check (octet_length(data::text) <= case when kind = 'list' then 1048576 else 262144 end) not valid;
