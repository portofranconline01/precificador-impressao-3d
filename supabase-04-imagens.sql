-- Espaço público para as capas dos modelos. Qualquer pessoa vê as imagens; só o administrador envia, troca ou apaga.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('modelos', 'modelos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "modelos: admin envia" on storage.objects;
drop policy if exists "modelos: admin altera" on storage.objects;
drop policy if exists "modelos: admin apaga" on storage.objects;

create policy "modelos: admin envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'modelos' and (select public.is_admin()));

create policy "modelos: admin altera" on storage.objects
  for update to authenticated
  using (bucket_id = 'modelos' and (select public.is_admin()))
  with check (bucket_id = 'modelos' and (select public.is_admin()));

create policy "modelos: admin apaga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'modelos' and (select public.is_admin()));

-- Leitura pelo admin: o Storage precisa dela para listar e apagar arquivos.
drop policy if exists "modelos: admin lê" on storage.objects;
create policy "modelos: admin lê" on storage.objects
  for select to authenticated
  using (bucket_id = 'modelos' and (select public.is_admin()));
