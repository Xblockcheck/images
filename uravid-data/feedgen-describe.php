<?php
header('Content-Type: application/json');
echo json_encode(array(
    'did' => 'did:web:uravid.com',
    'feeds' => array(
        array('uri' => 'at://did:plc:p5nkaeldcmp3fjvmn46ugtxr/app.bsky.feed.generator/uravid-ura'),
    ),
));
