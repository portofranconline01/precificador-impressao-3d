-- Permite guardar, além das fotos, arquivos 3D (STL, GLB e 3MF) para a visualização 360° na vitrine.
-- Atenção: o espaço é público, então qualquer pessoa com o link consegue baixar o arquivo 3D.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'model/stl', 'model/gltf-binary', 'model/3mf'
    ]
where id = 'modelos';
