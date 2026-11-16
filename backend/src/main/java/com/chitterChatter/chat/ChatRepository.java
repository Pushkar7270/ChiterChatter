package com.chitterChatter.chat;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.chitterChatter.User.UserModel;




public interface ChatRepository extends JpaRepository<ChatModel,Integer>{
    //query to see all members in the chat
    @Query("SELECT c.members FROM ChatModel c WHERE c.chatId = :chatId")
    List<UserModel> findMembersByChatId(@Param("chatId") Integer chatId);
    List<ChatModel> findByNameContainingIgnoreCase(String name);
    //find a specific member
    @Query("SELECT m FROM ChatModel c JOIN c.members m WHERE c.chatId = :chatId AND LOWER(m.userName) LIKE LOWER(CONCAT('%', :query, '%'))")
    List<UserModel> searchMembersInChat(@Param("chatId") Integer chatId, @Param("query") String query);
    
}