package com.chitterChatter.chat;

import org.springframework.stereotype.Service;

import com.chitterChatter.User.UserModel;
import com.chitterChatter.User.UserRepository;

import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;

@Service 
@RequiredArgsConstructor
public class ChatService {
    private final ChatRepository chatRepository;
    private final UserRepository userRepository;


    @Transactional 
    public ChatModel joinGroupchat(Integer chatId ,Integer userId){
        ChatModel chat = chatRepository.findById(chatId)
        .orElseThrow(() -> new RuntimeException("Chat not found"));

        if (chat.getChatType() == ChatType.DM) {
            throw new IllegalStateException("Cannot join a private DM");
        }

        UserModel user = userRepository.findById(userId)
                .orElseThrow(() -> new RuntimeException("User not found"));

        chat.getMembers().add(user);
        return chatRepository.save(chat);
    }
}

