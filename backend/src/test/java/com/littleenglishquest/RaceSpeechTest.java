package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class RaceSpeechTest {
    @Autowired MockMvc mvc;
    @MockitoBean RoomService rooms;

    private static byte[] streamedWave() {
        return ByteBuffer.allocate(144).order(ByteOrder.LITTLE_ENDIAN)
            .put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(0x7ffff024)
            .put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short) 1).putShort((short) 1)
            .putInt(22050).putInt(44100).putShort((short) 2).putShort((short) 16)
            .put("data".getBytes(StandardCharsets.US_ASCII)).putInt(0x7ffff000).array();
    }

    @Test
    void replacesStreamedPlaceholderLengths() {
        var wave = ByteBuffer.wrap(RaceSpeech.withActualSizes(streamedWave())).order(ByteOrder.LITTLE_ENDIAN);
        assertEquals(136, wave.getInt(4));
        assertEquals(100, wave.getInt(40));
    }

    @Test
    void servesTheByteRangesSafariRequests() throws Exception {
        when(rooms.raceListeningWord(any(), any(), any(), any())).thenReturn("sunny");
        try (var speech = mockStatic(RaceSpeech.class)) {
            speech.when(() -> RaceSpeech.wave("sunny")).thenReturn(streamedWave());
            String url = "/api/rooms/ABCDEFGH/word-race/audio/" + UUID.randomUUID() + "/" + UUID.randomUUID();
            mvc.perform(get(url).header("Range", "bytes=0-1")).andExpect(status().isPartialContent())
                .andExpect(header().string("Content-Range", "bytes 0-1/144"))
                .andExpect(header().string("Content-Type", "audio/wav"))
                .andExpect(content().bytes(new byte[] {'R', 'I'}));
            mvc.perform(get(url)).andExpect(status().isOk()).andExpect(header().string("Accept-Ranges", "bytes"));
        }
    }
}
