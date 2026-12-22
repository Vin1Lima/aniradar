-- Limite de tamanho por tipo de dado de cada conta: qualquer pessoa pode criar conta, e sem limite uma
-- só poderia encher o banco. 2 MB cabem milhares de títulos na lista.
-- "not valid": vale para o que for gravado daqui em diante, sem conferir nem mudar o que já existe.

alter table public.user_data add constraint user_data_size_check
  check (octet_length(data::text) <= 2097152) not valid;
